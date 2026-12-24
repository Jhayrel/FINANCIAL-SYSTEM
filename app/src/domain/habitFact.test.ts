import { describe, expect, it } from "vitest";

import { isAffordQuestion } from "./affordAsk";
import type { Debt } from "./debt";
import { opensDecision } from "./decision";
import { habitFactWords, habitQuestion, looksBack, readHabitFact } from "./habitFact";
import { thingIn } from "./figureAsk";
import { readHaveAsk } from "./haveAsk";
import { inListWords } from "./nameSaid";
import { asksRunway } from "./runwayAsk";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";
import { necessityAsked } from "./wantsAsk";

const lists = { ...LISTS, wallets: ["Cash", "Wallet A", "Wallet B"], savings: ["Savings Bank"] };
const said = (q: string, rows: readonly Transaction[] = ROWS): string | null => {
  const fact = readHabitFact(q, lists);
  return fact ? habitFactWords(fact, { rows, transactions: rows, asOf: TODAY }) : null;
};

describe("what they usually do is never weighed as a purchase", () => {
  it.each(["when do I usually get paid", "where do I eat the most", "what do I usually buy on weekends", "who do I give money to the most", "do I pay too many fees", "do I use wallet b at all", "do I eat out too much", "did I ever pay late"])("%s", (q) => {
    expect(looksBack(q)).toBe(true);
    expect(isAffordQuestion(q)).toBe(false);
    expect(opensDecision(q)).toBe(false);
  });
  it.each(["should I eat out", "can I afford to go out every weekend", "do I buy it or not", "do I have enough to eat out every week", "do I buy the 500 one, I always do"])("a decision stays one: %s", (q) => expect(looksBack(q)).toBe(false));
});

describe("a question in the words its own reader knows", () => {
  it.each([
    ["do I eat out too much", "am I spending too much on food"],
    ["do I spend too much on transport?", "am I spending too much on transport"],
    ["do I pay too many fees", "how much do I pay in fees every month"],
    ["where do I eat the most", "break down my food"],
    ["which bill do I pay the most for", "what is my biggest bill"],
    ["do I have enough money for my bills", "can I pay my bills this month"],
  ])("%s", (q, is) => expect(habitQuestion(q, LISTS)).toBe(is));
  it.each(["100 food cash", "do I have enough", "which bill is due next", "do I need a new bag"])("leaves %s", (q) => expect(habitQuestion(q, LISTS)).toBeNull());
  it.each([
    ["how many days since my last salary", "when was my last salary"],
    ["how long has it been since I last bought gas?", "when did I last bought gas"],
    ["when did I last get paid", "when was my last salary"],
    ["how long since I last got paid", "when was my last salary"],
  ])("how long ago: %s", (q, is) => expect(habitQuestion(q, { ...LISTS, revenueCategories: ["Salary", "Gifts"] })).toBe(is));
  it("never takes a sum they may lack for a name on a list", () => {
    expect(readHaveAsk("do I have enough for my bills", LISTS)).toBeNull();
  });
});

describe("when the pay comes", () => {
  it.each(["when do I usually get paid", "when is my payday?", "when is my next salary", "when does my pay come in", "what day do I get paid"])("%s", (q) => expect(readHabitFact(q, lists)).toEqual({ kind: "payday" }));
  it("says the day, the months it was seen in, and about when it is next", () => {
    const steady = ROWS.map((t) => (t.type === "Revenue" ? { ...t, amount: 900_000, total: 900_000 } : t));
    expect(said("when do I usually get paid", steady)).toBe("**Salary usually comes around the 1st.** It came on June 1, July 1 and August 1, ₱9,000.00 the last time. The next is about September 1, in 3 days.");
  });
  it("says so when no income is regular", () => {
    const none = ROWS.filter((t) => t.type !== "Revenue" || t.date > "2026-07-31");
    expect(said("when is my payday", none)).toContain("No income comes on a regular day yet");
    expect(said("when is my payday", none)).toContain("The last that came in was ₱5,000.00, Salary, on August 1, 2026");
  });
});

describe("weekends against weekdays", () => {
  const row = (n: number, date: string, item: string, pesos: number): Transaction => ({ ...ROWS.find((t) => t.item === "Food")!, id: `w${n}`, recordNumber: n, date, item, amount: pesos * 100, total: pesos * 100, description: "" });
  // August 2026: the 1st is a Saturday. 29 days, 9 of them on a weekend.
  const rows = [row(1, "2026-08-01", "Food", 600), row(2, "2026-08-09", "Fun", 300), row(3, "2026-08-04", "Food", 1000), row(4, "2026-08-15", "Food", 0)];
  it("holds a day of one to a day of the other", () => {
    expect(said("do I spend more on weekends", rows)).toContain("Yes: **₱100.00 a day on weekends, against ₱50.00 on weekdays**, over the last 29 days.");
  });
  it("names what it goes to, and a single entry that makes most of it", () => {
    const w = said("what do I usually buy on weekends", rows)!;
    expect(w.startsWith("On weekends it goes mostly to **Food and Fun**.")).toBe(true);
    expect(w).toContain("One entry is a large part of it: ₱600.00 on Food on August 1 (#0001).");
    expect(w).toContain("| Food | ₱600.00 | 67% |");
  });
  it("leaves one weekend, and too few days, alone", () => {
    expect(readHabitFact("what did I buy last weekend", lists)).toBeNull();
    expect(said("do I spend more on weekends", [row(1, "2026-08-25", "Food", 100)])).toContain("too few days");
  });
});

describe("whether an account is used", () => {
  it("counts its entries and names the last", () => {
    const own = ROWS.filter((t) => t.fromWallet === "Wallet B" || t.toWallet === "Wallet B");
    expect(said("do I use wallet b at all")).toContain(`**Yes: ${own.length} entries so far in 2026 moved money in or out of Wallet B.**`);
    expect(said("do I still use wallet a", ROWS.filter((t) => t.fromWallet !== "Wallet A" && t.toWallet !== "Wallet A"))).toBe("No: no entry has moved money in or out of Wallet A.");
  });
  it("leaves which to use for something to the decision", () => {
    expect(readHabitFact("do I use wallet b for this 500 dinner", lists)).toBeNull();
    expect(readHabitFact("should I use wallet b", lists)).toBeNull();
  });
});

describe("the words around a kind", () => {
  it("knows a list name in the singular and the plural", () => {
    const kinds = { ...LISTS, spendingTypes: ["Groceries", "Snacks", "Charity", "News"].map((name) => ({ name, remark: "" })) };
    expect(thingIn("grocery", kinds)?.item).toBe("Groceries");
    expect(thingIn("my snack", kinds)?.item).toBe("Snacks");
    expect(thingIn("charities", kinds)?.item).toBe("Charity");
    expect(thingIn("new", kinds)?.item ?? null).toBeNull();
  });
  it("reads days since a last one as looking back, never as how long money lasts", () => {
    expect(asksRunway("how many days since my last salary")).toBe(false);
    expect(asksRunway("how long has it been since I last had money")).toBe(false);
    expect(asksRunway("how many days will my money last")).toBe(true);
    expect(asksRunway("how long will my money last since I lost my job")).toBe(true);
  });
  it("reads a share that is wants, or needs", () => {
    expect(necessityAsked("how much of my spending is wants")?.label).toBe("Wants");
    expect(necessityAsked("how much of my money goes to needs")?.label).toBe("Needs");
    expect(necessityAsked("is it necessary to pay it now")).toBeNull();
  });
});

describe("the basics: what came in, who paid back, the last few, one bill against itself", () => {
  const bills = { ...lists, bills: ["Water", "Home Internet"], subscriptions: [] as string[] };
  const at = (q: string): ReturnType<typeof readHabitFact> => readHabitFact(q, bills, TODAY);
  const say = (q: string, rows: readonly Transaction[] = ROWS, debts: readonly Debt[] = []): string => habitFactWords(at(q)!, { rows, transactions: rows, asOf: TODAY, debts });
  const as = (over: Partial<Transaction>): Transaction => ({ ...ROWS[0]!, ...over });

  // 29 August 2026 is a Saturday.
  it.each([
    ["how much did I earn yesterday", "2026-08-28", "2026-08-28", "yesterday"],
    ["how much money came in this week", "2026-08-24", "2026-08-29", "this week"],
    ["did any money come in last week", "2026-08-17", "2026-08-23", "last week"],
    ["how much did I receive on august 1", "2026-08-01", "2026-08-01", "on August 1, 2026"],
  ])("%s", (q, from, to, name) => expect(at(q)).toEqual({ kind: "came", from, to, name }));
  it.each(["how much did I spend yesterday", "how much did I earn this month", "how much did I receive from Ana yesterday", "how much should I earn this week"])("leaves %s", (q) => expect(at(q)?.kind).not.toBe("came"));

  it("says what came in, and the last one when nothing did", () => {
    expect(say("how much did I receive on august 1")).toMatch(/^\*\*₱5,000\.00 came in on August 1, 2026\*\*, over 1 entry: Salary ₱5,000\.00 on August 1 \(#\d{4}\)\.$/);
    expect(say("how much money came in this week")).toContain("**No income came in this week (August 24 to August 29).** The last was ₱5,000.00, Salary, on August 1, 2026");
  });
  it("keeps borrowed money apart from income", () => {
    const rows = [...ROWS, as({ id: "b1", recordNumber: 90, date: "2026-08-28", type: "Debt", category: "", item: "", amount: 70_000, total: 70_000, debtEffect: "draw", debtId: "d1" })];
    expect(say("how much did I earn yesterday", rows)).toContain("Another ₱700.00 came in that is not income: borrowed, or paid back to you (#0090).");
  });
  it("names who paid back, and how much", () => {
    const debts = [{ id: "d1", counterparty: "Ana" }] as unknown as Debt[];
    const back = (n: number, date: string, amount: number): Transaction => as({ id: `c${n}`, recordNumber: n, date, type: "Debt", category: "", item: "", amount, total: amount, debtEffect: "collect", debtId: "d1" });
    for (const q of ["who paid me back", "did anyone pay me back?", "who has paid me"]) expect(at(q)).toEqual({ kind: "paidBack" });
    expect(say("who paid me back", [...ROWS, back(91, "2026-08-03", 10_000), back(92, "2026-08-20", 5_000)], debts)).toContain("**Ana paid you back so far in 2026, ₱150.00 in all.**\n\n| From | Paid back | Last |\n|---|---:|---|\n| Ana | ₱150.00 | ₱50.00 on August 20, #0092 |");
    expect(say("who paid me back")).toBe("Nobody has paid you back so far in 2026: no entry is on record for it.");
  });
  it("adds up the last few, each kind of money apart", () => {
    expect(at("what is the total of my last 5 entries")).toEqual({ kind: "lastFew", n: 5 });
    expect(at("how much were my last 3 transactions")).toEqual({ kind: "lastFew", n: 3 });
    const w = say("what is the total of my last 3 entries");
    const last = [...ROWS].sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber).slice(0, 3);
    expect(w.startsWith("**Your last 3 entries: ")).toBe(true);
    for (const t of last) expect(w).toContain(`#${String(t.recordNumber).padStart(4, "0")}`);
  });
  it("holds a bill to its own past", () => {
    for (const q of ["is my water bill higher than usual", "how much did my water go up", "did my water bill go down"]) expect(at(q)).toEqual({ kind: "bill", item: "Water" });
    expect(say("how much did my water go up")).toContain("**Water went up by ₱10.00, 7%:** ₱150.00 on July");
    expect(say("is my internet more expensive")).toContain("**Home Internet did not change: ₱999.00 both times**");
    expect(say("is my internet more expensive")).toContain("That is its usual amount, going by the one before it.");
    expect(at("is my water bill over the limit")).toBeNull();
  });
  it.each([
    ["do I have more money than last month", "why did my balance change since last month"],
    ["am I better off than last year", "why did my net worth change since last year"],
    ["do I have less money now", "why did my balance change since last month"],
  ])("held against what was held then: %s", (q, is) => expect(habitQuestion(q, LISTS)).toBe(is));
});

describe("a list name as the list has it", () => {
  it("puts the singular as the name, after a word a name follows", () => {
    const names = ["Groceries", "Drinks", "Gift", "Gifts"];
    expect(inListWords("what's left of my grocery budget", names)).toBe("what's left of my groceries budget");
    expect(inListWords("can I drink it", names)).toBe("can I drink it");
    expect(inListWords("how much on gift", names)).toBe("how much on gift");
  });
});
