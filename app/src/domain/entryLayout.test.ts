/** Every shape in which an answer names entries, drawn as rows (28 December 2026). Invented data. */
import { describe, expect, it } from "vitest";

import { entryLinesApart, layEntries, type EntryFinder, type LaidList, onDaySaid } from "./entryLayout";
import { searchLedger } from "./ledgerSearch";
import { databaseFor, periodOf, plainEntryWords, readPlainEntryAsk, workPlainEntryAsk } from "./plainEntryAsk";
import { readableDates, readRich } from "./richText";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

const row = (n: number, date: string, item: string, pesos: number, more: Partial<Transaction> = {}): Transaction =>
  ({ id: `e${n}`, recordNumber: n, date: date as IsoDate, type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item, description: "", amount: pesos * 100, fee: 0, total: pesos * 100, notes: "", status: "Paid", ...more }) as unknown as Transaction;
const ROWS = [
  row(101, "2026-12-26", "Food", 720, { description: "lunch" }), row(102, "2026-12-26", "Food", 330, { description: "dinner" }), row(103, "2026-12-20", "Food", 600),
  row(104, "2026-12-18", "Camping", 2000), row(105, "2026-12-27", "", 500, { type: "Transfer" as Transaction["type"], toWallet: "Bank", fee: 1000, total: 51_000 }),
  row(106, "2026-12-15", "Drinks", 50), row(107, "2026-12-15", "Drinks", 50), row(108, "2026-11-15", "Water", 150, { category: "Bills" as Transaction["category"] }), row(109, "2026-12-16", "Gas", 50, { fromWallet: "Bank" }),
  row(110, "2026-12-10", "Pay Later", 900, { type: "Debt" as Transaction["type"], fromWallet: "", toWallet: "Cash", debtEffect: "draw" } as Partial<Transaction>),
];
const finder: EntryFinder = {
  find: (n) => { const r = ROWS.find((t) => t.recordNumber === n); return r ? { row: r, binned: n === 104 } : null; },
  on: (total, day) => ROWS.filter((t) => t.total === total && t.date.endsWith(day)),
};
/** Each block as what is drawn: numbers for entries, words for the rest. */
const drawn = (text: string, prose = true): string[] => {
  const blocks = readRich(entryLinesApart(readableDates(text)));
  const { inPlace, under } = layEntries(blocks, finder, prose);
  const show = (l: LaidList): string[] => l.items.map((i) => ("entry" in i ? `${i.entry.row.recordNumber}${i.entry.about ? ` (${i.entry.about})` : ""}${i.entry.note ? ` [${i.entry.note}]` : ""}` : "head" in i ? `${i.head}:` : i.spans.map((s) => s.text).join("")));
  return blocks.flatMap((b, i) => {
    const l = inPlace.get(i);
    const own = l === null ? [] : l ? show(l) : [b.kind === "paragraph" ? "words" : b.kind];
    return [...own, ...(under.get(i) ? show(under.get(i)!) : [])];
  });
};

describe("entries in a list", () => {
  it.each([
    ["with its number and a reason", "- #0101: ₱720.00 for Food from Cash on 2026-12-26, twice your usual meal", ["101 (Twice your usual meal)"]],
    ["with only its number", "- #0101 Food from Cash\n- #0103 Food", ["101", "103"]],
    ["with only its amount and day", "- ₱330.00 for Food on December 26, 2026 from Cash\n- ₱600.00 for Food on Dec 20", ["102", "103"]],
    ["name first, number in brackets", "- **Food** (#0102): ₱330.00 on Dec 26\n- **Camping** (#0104): ₱2,000.00", ["102", "104 [In the bin now]"]],
    ["several on one line", "- **Meals:** #0101 ₱720.00, #0102 ₱330.00 and #0103 ₱600.00\n- **Camping:** #0104 ₱2,000.00", ["Meals:", "101", "102", "103", "Camping:", "104 [In the bin now]"]],
    ["a transfer named for its fee", "- #0105 Transaction Fee: ₱10.00", ["105 (₱10.00 of it is the fee)"]],
    ["two alike, taken in turn", "- Drinks: ₱50.00 on December 15, 2026\n- Drinks: ₱50.00 on December 15, 2026", ["106", "107"]],
    ["no list mark at all", "**#0101** · Food · ₱720.00 · Dec 26, 2026\n**#0102** · Food · ₱330.00 · Dec 26, 2026", ["101", "102"]],
  ])("%s", (_, text, want) => expect(drawn(text)).toEqual(want));

  it.each([
    ["a sentence with an entry in it", "- You spent more on Food than #0101 suggests\n- Water is not paid yet"],
    ["a figure that is not the entry's", "- #0101 cost ₱200.00 more than usual\n- Water took ₱150.00"],
    ["an amount and day no entry has", "- Food: ₱999.00 on December 26, 2026"],
    ["an amount with no day", "- Food: ₱720.00\n- Camping: ₱2,000.00"],
    ["a number no entry has", "- #0999: ₱1.00 for Food"],
  ])("leaves %s in words", (_, text) => expect(drawn(text, false)).toEqual(["list"]));
});

describe("entries in a table or a group", () => {
  it("a table with a number column", () =>
    expect(drawn("| Entry | Date | What | Amount | Why |\n|---|---|---|---|---|\n| #0101 | 2026-12-26 | Food | ₱720.00 | the largest meal |\n| #0103 | 2026-12-20 | Food | ₱600.00 | |")).toEqual(["101 (The largest meal)", "103"]));
  it("a table with no number, by amount and day", () => expect(drawn("| Date | What | Amount |\n|---|---|---|\n| Dec 26, 2026 | Food | ₱330.00 |\n| Dec 20, 2026 | Food | ₱600.00 |")).toEqual(["102", "103"]));
  it.each([
    "| Month | Food | Water |\n|---|---|---|\n| November 2026 | ₱0.00 | ₱150.00 |\n| December 2026 | ₱1,650.00 | ₱0.00 |",
    "| Entry | Amount | Share | Usual | Gap |\n|---|---|---|---|---|\n| #0101 | ₱720.00 | 43% | ₱300.00 | ₱423.00 |",
    "| Entry | Amount |\n|---|---|\n| #0101 | ₱5.00 |",
  ])("a table that compares stays a table", (t) => expect(drawn(t)).toEqual(["table"]));
  it("a name with its fields under it", () =>
    expect(drawn("1. **Food, ₱720.00**\n   - Date: December 26, 2026\n   - Wallet: Cash\n   - Entry: #0101\n2. **Food, ₱600.00**\n   - Date: December 20, 2026\n   - Entry: #0103")).toEqual(["101", "103"]));
});

describe("entries in a sentence", () => {
  it("gets rows under it when it names several, or is the whole answer", () => {
    expect(drawn("The largest was #0101 for ₱720.00, and the next was #0103 for ₱600.00.")).toEqual(["words", "101", "103"]);
    expect(drawn("Your last Water bill was ₱150.00 on November 15, 2026.")).toEqual(["words", "108"]);
    expect(drawn("The last one is #0103, for ₱600.00.")).toEqual(["words", "103"]);
  });
  it("is left alone in passing, while being written, and when it is listed already", () => {
    expect(drawn("You are over. It ran out on #0101.\n\n- **Food** ₱1,650.00\n- **Water** ₱0.00\n\nTry a limit.")).toEqual(["words", "list", "words"]);
    expect(drawn("The largest was #0101, then #0103.", false)).toEqual(["words"]);
    expect(drawn("It ran out on #0101.\n\n- #0101: ₱720.00\n- #0102: ₱330.00")).toEqual(["words", "101", "102"]);
  });
});

describe("a search that says when", () => {
  it("keeps to it, and says so when there is none", () => {
    const within = { from: "2026-12-01" as IsoDate, to: "2026-12-31" as IsoDate, when: "December 2026" };
    expect(searchLedger("food", ROWS, within)).toContain("3 entries mention");
    expect(searchLedger("water", ROWS, within)).toContain('**No entry mentions "water" in that time (December 2026).** There is one in all:\n\n- #0108');
    expect(periodOf("Burger Palace this month", reference, asOf)).toMatchObject({ bare: "Burger Palace", said: true, from: "2026-12-01" });
  });
});

const reference = { wallets: ["Cash", "Bank"], savings: [], credit: [], spendingTypes: [{ name: "Food" }, { name: "Gas" }, { name: "Drinks" }, { name: "Camping" }], bills: ["Water"], subscriptions: ["Netflix"], revenueCategories: [] } as unknown as ReferenceLists;
const asOf = "2026-12-28" as IsoDate;
const answer = (q: string): string | null => {
  const ask = readPlainEntryAsk(q, reference, asOf);
  return ask && plainEntryWords(ask, workPlainEntryAsk(ask, ROWS));
};

describe("questions about entries, asked in passing", () => {
  it.each([
    ["did I buy gas this month", "**Yes: once in December 2026, ₱50.00.**", 1],
    ["did I pay water in December", "**No, nothing for Water in December 2026.** The last one before that:", 1],
    ["did i buy lunch this month?", "**Yes: once in December 2026, ₱720.00.**", 1],
    ["what were the last 3 things I added", "**The last 3 you added, newest first:**", 3],
    ["show me the transfers with a fee this month", "**1 transfer had a fee in December 2026: ₱10.00 in fees.**", 1],
    ["what did I borrow this month", "**You borrowed ₱900.00 in December 2026, in 1 entry.**", 1],
    ["what made my food spending so high in December", "**Food took ₱1,650.00 in December 2026, over 3 entries.** That is ₱1,650.00 more than its usual month, ₱0.00.", 3],
    ["which bills did I pay in November", "**One bill or subscription paid in November 2026, ₱150.00.**", 1],
    ["show me the entry with the biggest fee", "**The largest fee so far is ₱10.00**", 1],
    ["did I buy gas this year", "**Yes: once in 2026, ₱50.00.**", 1],
    ["compare my two biggest purchases this month", "**The 2 largest purchases in December 2026, ₱2,720.00 together.**", 2],
  ])("%s", (q, lead, n) => {
    const said = answer(q);
    expect(said).toContain(lead);
    expect(said!.split("\n").filter((l) => /^- #/.test(l))).toHaveLength(n);
  });
  it("opens the Database on what was named", () => expect([databaseFor("open the database for food this month"), databaseFor("open the database"), databaseFor("go to database and show me gas")]).toEqual(["food this month", null, "gas"]));
  it.each(["did I pay everything this month", "should I buy gas", "did I borrow money from Ana and pay her", "why is my budget so high", "buy gas 50", "did I spend more than last month", "how much did I spend on food", "what did I buy yesterday"])("is something else: %s", (q) => expect(answer(q)).toBeNull());
});

describe("a day said without its year", () => {
  const rows = [row(1, "2026-01-20", "Netflix", 239), row(2, "2026-12-20", "Netflix", 239)];
  it("is the newest one, unless that day is still to come", () => {
    expect(onDaySaid(rows, "12-20", "2026-12-30" as IsoDate).map((t) => t.recordNumber)).toEqual([2]);
    expect(onDaySaid(rows, "01-20", "2026-12-30" as IsoDate)).toEqual([]);
    expect(onDaySaid(rows, "2026-01-20", "2026-12-30" as IsoDate).map((t) => t.recordNumber)).toEqual([1]);
    expect(onDaySaid(rows, "01-20", "2026-06-30" as IsoDate).map((t) => t.recordNumber)).toEqual([1]);
  });
});
