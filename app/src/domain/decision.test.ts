import { describe, expect, it } from "vitest";
import { decisionTalk, decisionWords, decisionWorked, opensDecision, readDecision, weighsFirst, withTheThing, type DecisionInput } from "./decision";
import { LISTS } from "./smallLedger.testkit";
import { formatMoney } from "./money";
import type { Transaction } from "./types";

/*
 * Invented: work that pays on the 2nd, PHP 1,600.00 in the wallets on the
 * 23rd, and the internet plan due again on the 11th of the month after.
 */
const TODAY = "2026-08-23";
let n = 0;
const row = (date: string, item: string, amount: number, over: Partial<Transaction> = {}): Transaction => ({
  id: `d${(n += 1)}`,
  recordNumber: n,
  date,
  type: "Spending",
  fromWallet: "Wallet A",
  toWallet: "",
  category: LISTS.bills.includes(item) ? "Bills" : "Spending",
  item,
  description: "",
  amount,
  fee: 0,
  total: amount,
  notes: "",
  status: "Paid",
  ...over,
});
const income = (date: string, amount: number): Transaction => row(date, "Salary", amount, { type: "Revenue", category: "Revenue", fromWallet: "", toWallet: "Wallet A", status: "Received" });

const PAY = [income("2026-06-03", 900_000), income("2026-07-02", 900_000), income("2026-08-02", 900_000)];
/** Food at PHP 100.00, twice a week. */
const FOOD = Array.from({ length: 16 }, (_, i) => row(new Date(Date.UTC(2026, 5, 27) + i * 3.6 * 86_400_000).toISOString().slice(0, 10), "Food", 10_000));
const INTERNET = ["2026-06-11", "2026-07-11", "2026-08-11"].map((d) => row(d, "Home Internet", 170_000));
const TREATS = [row("2026-07-10", "Self Care", 50_000, { description: "treat for Dan" }), row("2026-08-10", "Self Care", 50_000, { description: "treat for Ana" })];
/** Whatever is left above PHP 1,600.00 goes on one repair, so the wallets hold exactly that. */
const ledger = (more: readonly Transaction[] = PAY): Transaction[] => {
  const rows = [...more, ...FOOD, ...INTERNET, ...TREATS];
  const left = rows.reduce((s, t) => s + (t.type === "Revenue" ? t.total : -t.total), 0);
  return [...rows, row("2026-08-12", "Repairs", left - 160_000)];
};
const input = (transactions: readonly Transaction[], over: Partial<DecisionInput> = {}): DecisionInput => ({ transactions, reference: LISTS, budgets: {}, debts: [], asOf: TODAY, ...over });
const read = (said: readonly string[], now: string, given = input(ledger())): NonNullable<ReturnType<typeof readDecision>> => {
  const talk = decisionTalk(said, now);
  if (!talk) throw new Error(`not a decision: ${now}`);
  const d = readDecision(talk, given);
  if (!d) throw new Error(`nothing worked out: ${now}`);
  return d;
};
const VISIT = "my friend from another town will be here today, should I treat them, we are planning to go to the sea and the park and eat out";

describe("whether a message is a decision to weigh", () => {
  it("is one when it asks leave to do something that costs money", () => {
    for (const t of [VISIT, "can i go out with my friends tonight?", "is it ok to buy shoes", "should we order pizza", "pwede ba akong bumili ng sapatos", "I'm really hungry, can I afford burgers tonight", "is it fine to go to the park later"]) {
      expect(opensDecision(t), t).toBe(true);
    }
  });

  it("is not one when it asks for the records, a figure, or something done with the app", () => {
    for (const t of ["can i have a list of my entries", "can i get my statement for july", "should i delete this entry", "can i export that", "how much can i spend today", "what can i buy with 500", "can i change my budget", "can we add 50 for food", "should i raise my food limit", "why is the 18th red?", "can i see my food"]) {
      expect(opensDecision(t), t).toBe(false);
    }
  });
});

describe("a decision that stays with the conversation", () => {
  it("takes in every reply that is about it", () => {
    const said = [VISIT];
    for (const t of ["thats a question", "maybe 1000 or 3000", "whats your verdict?", "so no going out?", "if we leave out September or use credit?", "What can you recommend?", "I mean about the situation tonight, what can you recommend", "why?", "what about tomorrow instead", "even 300?"]) {
      expect(decisionTalk(said, t), t).toEqual({ opened: VISIT, since: [...said.slice(1), t] });
      said.push(t);
    }
  });

  it("leaves out a message with a subject of its own, and one after it", () => {
    for (const t of ["how much did i spend last month", "can you make me a budget for september", "why 18 is red?", "show me a chart of my food", "what are my debts", "i paid 150 for lunch with cash at the market near the school today before class started"]) {
      expect(decisionTalk([VISIT], t), t).toBeNull();
    }
    expect(decisionTalk([VISIT, "how much did i spend last month"], "why?")).toBeNull();
  });

  it("goes back to what a repeat was about, and starts again on a new one", () => {
    expect(decisionTalk([VISIT, "maybe 1000", "can i go out then?"], "yes or no")).toEqual({ opened: VISIT, since: ["maybe 1000", "can i go out then?", "yes or no"] });
    expect(decisionTalk([VISIT, "how much did i spend last month"], "should i buy shoes for 800")).toEqual({ opened: "should i buy shoes for 800", since: [] });
  });

  it("is another decision for another thing, and the same one for how to pay it", () => {
    expect(decisionTalk([VISIT], "should i buy shoes for 800")).toEqual({ opened: "should i buy shoes for 800", since: [] });
    expect(decisionTalk(["is it ok to borrow 500 from Ana"], "or should i use my credit card")?.opened).toBe("is it ok to borrow 500 from Ana");
    expect(decisionTalk(["should i buy a new bag for 700"], "what if i use my savings")?.since).toHaveLength(1);
  });

  it("is not where an entry or an order goes", () => {
    for (const t of ["add 300 food cash", "paid 350 for the movie", "delete the last one", "set a plan for it", "i bought it 700 cash"]) expect(decisionTalk([VISIT], t), t).toBeNull();
  });

  it("names the thing when they say they got it", () => {
    expect(withTheThing(["should i buy a new bag for 700", "what if i use my savings"], "ok i bought it 700 cash")).toBe("i bought new bag 700 cash");
    expect(withTheThing(["can i afford running shoes this week?"], "got them, 1200 from Wallet A")).toBe("got running shoes, 1200 from Wallet A");
    expect(withTheThing(["should i buy a new bag for 700", "paid 90 for lunch"], "i bought it 700 cash")).toBeNull();
    expect(withTheThing([VISIT], "i bought it 700 cash")).toBeNull();
    expect(withTheThing(["should i buy a new bag"], "i bought lunch 90 cash")).toBeNull();
  });

  it("does not read the owner's notes to themselves", () => {
    expect(decisionTalk([VISIT, "//fix this the reasoning"], "maybe 1000")).toEqual({ opened: VISIT, since: ["maybe 1000"] });
    expect(opensDecision("//should i buy shoes")).toBe(false);
  });
});

describe("what the decision comes to", () => {
  it("measures the money to the day before pay usually comes, with next month's bills not in it", () => {
    const d = read([], VISIT);
    expect(d).toMatchObject({ wallets: 160_000, safeToday: 0, until: "2026-09-01", daysAfter: 9, aheadKept: 0, room: 160_000 });
    expect(d.ahead).toEqual([{ name: "Home Internet", amount: 170_000, on: "2026-09-11" }]);
    expect(d.pay).toMatchObject({ item: "Salary", amount: 900_000, next: "2026-09-02" });
    // 16 lunches of PHP 100.00 in sixty days is PHP 26.67 a day, over nine days PHP 240.03.
    expect(d.food).toEqual({ name: "Food", perDay: 2_667 });
    expect(d.most).toBe(135_000);
    expect(d.places).toEqual(["the sea", "the park"]);
  });

  it("weighs each amount named: enough, tight, or not there", () => {
    const d = read([VISIT], "maybe 1000 or 1,500 or 3k");
    expect(d.amounts.map((a) => [a.amount, a.leaves, a.fit])).toEqual([
      [100_000, 60_000, "yes"],
      [150_000, 10_000, "tight"],
      [300_000, -140_000, "no"],
    ]);
    const words = decisionWords(d, formatMoney);
    expect(words).toContain("**Yes, ₱1,000.00 works, but not ₱1,500.00 or ₱3,000.00.**");
    // Side by side since 23 December 2026: spending nothing, then each sum.
    expect(words).toContain("| Nothing | ₱1,600.00 | ₱177.77 |");
    expect(words).toContain("| ₱1,000.00 | ₱600.00 | ₱66.66 |");
    expect(words).toContain("Your food usually takes ₱26.67 a day.");
    expect(words).toContain("| ₱3,000.00 | ₱1,400.00 short | |");
  });

  it("gives the reason, and what a late pay would mean, and never counts the pay", () => {
    const words = decisionWords(read([], VISIT), formatMoney);
    expect(words).toContain("Safe to spend says ₱0.00 because it keeps ₱1,700.00 back for September's first bills, due from September 11, in case nothing comes in.");
    expect(words).toContain("₱9,000.00 from Salary came on June 3, July 2 and August 2, so the next is usually about September 2, before any of them.");
    expect(words).toContain("If that money comes late, September's first bills are");
    expect(words).toContain("The sea and the park cost only the ride there");
    expect(words).not.toContain("10,600");
  });

  it("keeps next month's bills when nothing says money comes, unless they ask to leave them out", () => {
    const once = [income("2026-08-02", 2_700_000)];
    const kept = read([], "can i go out with friends tonight", input(ledger(once)));
    expect(kept).toMatchObject({ pay: null, aheadKept: 170_000, room: -10_000 });
    const out = read(["can i go out with friends tonight"], "what if we exclude september?", input(ledger(once)));
    expect(out).toMatchObject({ leftOut: true, aheadKept: 0, until: "2026-08-31", room: 160_000 });
    expect(decisionWords(out, formatMoney)).toContain("With September left out: you have ₱1,600.00 to last until August 31.");
  });

  it("goes by money they said is coming when it is sooner", () => {
    const d = read([], "can i go out with friends tonight", input(ledger(), { expected: { amount: 200_000, on: "2026-08-28" } }));
    expect(d).toMatchObject({ until: "2026-08-27", daysAfter: 4 });
    expect(decisionWords(d, formatMoney)).toContain("You said ₱2,000.00 is coming on August 28");
  });

  it("says a pay that is late, and does not wait for it", () => {
    const d = read([], "can i go out with friends tonight", input([...ledger(), row("2026-09-04", "Food", 10_000)], { asOf: "2026-09-05" }));
    expect(d.pay).toBeNull();
    expect(d.late).toMatchObject({ item: "Salary", late: true });
    expect(decisionWorked(d, formatMoney)).toContain("₱9,000.00 from Salary usually comes by now (June 3, July 2 and August 2) and is not in yet.");
  });

  it("gives a limit and not a yes when nothing says what it costs", () => {
    expect(decisionWords(read([], "is it ok to buy shoes"), formatMoney)).toContain("**It depends on the price: up to about ₱1,350.00 works.**");
    expect(decisionWords(read([], "can i go to the park later"), formatMoney)).toContain("**Yes, go, and keep it to about ₱1,350.00.**");
  });

  it("adds what they add to it", () => {
    expect(read(["can i watch a movie with friends", "its 350"], "and popcorn 200").amounts.map((x) => x.amount)).toEqual([55_000]);
    expect(read(["can i watch a movie with friends", "its 350"], "or 200").amounts.map((x) => x.amount)).toEqual([20_000]);
  });

  it("says why nothing is free when what is due is more than there is", () => {
    const d = read(["can we eat out tonight"], "is 300 ok", input([...ledger(), row("2026-08-14", "Repairs", 170_000)]));
    expect(d.room).toBe(-10_000);
    const words = decisionWords(d, formatMoney);
    expect(words).toContain("No, not ₱300.00.");
    expect(words).toContain("so nothing is free. ₱9,000.00 from Salary usually comes about September 2.");
    expect(words).not.toMatch(/₱0\.00 to last|comes late/);
  });

  it("weighs borrowing against what is already there", () => {
    expect(decisionWords(read([], "is it ok to borrow 500 from Ana"), formatMoney)).toContain("**No need to borrow: ₱500.00 is in your wallets.**");
    expect(decisionWords(read([], "is it ok to borrow 2000 from Ana"), formatMoney)).toContain("**Only if it cannot wait: ₱2,000.00 is owed back out of next month's money.**");
  });

  it("leaves a bill, and a sum saved for over months, to the parts that answer them", () => {
    expect(readDecision(decisionTalk([], "can i pay my home internet now")!, input(ledger()))).toBeNull();
    expect(readDecision(decisionTalk([], "can i afford a laptop for 60000")!, input(ledger()))).toBeNull();
  });

  it("hands the model the whole talk, the call and how to answer, with nothing to work out", () => {
    const worked = decisionWorked(read([VISIT, "maybe 1000 or 3000"], "whats your verdict?"), formatMoney);
    expect(worked).toContain('Since then they said: "maybe 1000 or 3000", "whats your verdict?".');
    expect(worked).toContain("The call, going by the figures under it: Yes, ₱1,000.00 works, but not ₱3,000.00.");
    expect(worked).toContain("never give that as the whole reason");
    expect(worked).toContain("Do no arithmetic");
  });

  it("answers why with the reason, and a plain nudge with the call", () => {
    expect(decisionWords(read([VISIT], "why?"), formatMoney)).toContain("Safe to spend says ₱0.00 because");
    expect(decisionWords(read([VISIT, "maybe 1000"], "whats your verdict?"), formatMoney)).toBe(
      "**My view: yes, ₱1,000.00 works.** ₱1,000.00: leaves ₱600.00, ₱66.66 a day until September 1; your food usually takes ₱26.67. The sea and the park cost only the ride there: the food is the part to keep small.\n\nIf that money comes late, September's first bills are ₱1,100.00 short.",
    );
  });
});

/** 23 December 2026: letting next month's bills go was an allocation card, "whats your say about this" lost the question, and "forget the 500k" was a purchase. */
describe("letting next month go, and staying on the question", () => {
  const LET_GO = "If I set aside next months bills and spend the money today would it be great?";
  it.each([
    [[], LET_GO],
    [[], "I'm hungry and I want to spend 300 to 500 on food today at the night market. Whats your say about letting go of next months bills"],
    [[], "can I use September's bill money tonight for food?"],
    [[LET_GO], "But whats your say about this?"],
    [[LET_GO], "Thats not the question"],
    [[LET_GO], "what if I only spend 200?"],
  ] as [string[], string][])("%j then %s", (said, now) => {
    expect(weighsFirst(said, now)).toBe(true);
    expect(decisionTalk(said, now)).not.toBeNull();
  });
  it.each([[[], "what will I spend for september bills"], [[], "move 500 of the food budget to gas"], [[], "allocate 800 for gas"], [[], "how much are next months bills?"]] as [string[], string][])("not: %j then %s", (said, now) => expect(weighsFirst(said, now)).toBe(false));

  it("an opinion opens with one, and a missed question is said back", () => {
    expect(decisionWords(read([LET_GO], "But whats your say about this?"), formatMoney)).toMatch(/^\*\*My view: /);
    expect(decisionWords(read([LET_GO], "Thats not the question"), formatMoney)).toContain(`You asked: "${LET_GO}"`);
  });
  it("sums imagined and taken back are not weighed", () => {
    const words = decisionWords(read(["what if I have 500k salary", LET_GO], "forget the 500k thats just a scenario"), formatMoney);
    expect(words).toContain("₱500,000.00 is left out from here on.");
    expect(words).not.toMatch(/₱500,000\.00:/);
  });
  it("two sums are set side by side with spending nothing", () => {
    const words = decisionWords(read([], "I want to spend 300 to 500 on food today. Whats your say about letting go of next months bills"), formatMoney);
    expect(words).toMatch(/\| Nothing \|[^\n]+\n\| ₱300\.00 \|[^\n]+\n\| ₱500\.00 \|/);
  });
});

/** 24 December 2026: groceries, "or do i just loan?", was told to borrow, and "that will break my budget, just what is missing" lost the groceries. */
describe("something with a usual price, borrowed for or bought smaller", () => {
  const GROCERIES = [row("2026-07-05", "Food", 30_000, { description: "groceries" }), row("2026-07-19", "Food", 250_000, { description: "groceries" }), row("2026-08-06", "Food", 260_000, { description: "groceries" })];
  const given = input(ledger([...PAY, ...GROCERIES]), { budgets: { "2026": { spending: Array.from({ length: 12 }, () => 2_000_000), billsSubs: Array.from({ length: 12 }, () => 200_000) } } as unknown as DecisionInput["budgets"] });
  const ASKED = "Can I afford to buy groceries today or do i just loan?";

  it("leads with what can be done without borrowing, by what theirs have cost", () => {
    const words = decisionWords(read([], ASKED, given), formatMoney);
    expect(words.split("\n")[0]).toMatch(/without borrowing/);
    expect(words).toContain("groceries usually come to ₱2,500.00: 3 of them, from ₱300.00 to ₱2,600.00");
    expect(words).toMatch(/\| Nothing \|[^\n]+\n\| ₱300\.00 \|/);
  });

  it("stays on them when the budget is the worry, and keeps to what is held", () => {
    const now = "That will break my budget, so work it out on what I already have, just the missing ingredients";
    expect(weighsFirst([ASKED], now)).toBe(true);
    const d = read([ASKED], now, given);
    expect(d.insideBudget).toBe(true);
    expect(decisionWords(d, formatMoney).split("\n")[0]).toMatch(/^\*\*Yes, for what is missing: up to about ₱[\d,.]+/);
  });
});
