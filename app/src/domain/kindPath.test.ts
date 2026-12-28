/** One very hard question of 28 December 2026, with every part of it worked out. Invented data. */
import { describe, expect, it } from "vitest";

import { offWhole, withSigns, withWholeTable } from "./answerWhole";
import { readAskedFigure } from "./askedFigures";
import { readInvestigateAsk } from "./investigateAsk";
import { kindPathWords, readKindPath, workKindPath } from "./kindPath";
import { lineAsks } from "./lineAsks";
import type { IsoDate, Transaction } from "./types";

const asOf = "2026-12-28" as IsoDate;
const KINDS = ["Drinks", "Camping", "Pets", "Food", "Repairs", "Gas"];
let n = 0;
const row = (date: string, item: string, pesos: number, more: Partial<Transaction> = {}): Transaction => {
  n += 1;
  const [amount, fee] = [pesos * 100, more.fee ?? 0];
  return { id: `k${n}`, recordNumber: n, date: date as IsoDate, type: "Spending", fromWallet: "Wallet A", toWallet: "", category: "Spending", item, description: "", amount, notes: "", status: "Paid", ...more, fee, total: amount + fee } as unknown as Transaction;
};
const ROWS = [
  row("2026-10-04", "Drinks", 500), row("2026-11-04", "Drinks", 2_000, { fee: 1_500 }), row("2026-12-04", "Drinks", 700),
  row("2026-10-05", "Pets", 100), row("2026-11-05", "Pets", 900), row("2026-12-05", "Pets", 300),
  row("2026-10-06", "Food", 4_000), row("2026-11-06", "Food", 3_500), row("2026-12-06", "Food", 1_000),
  row("2026-10-07", "Repairs", 10), row("2026-11-07", "Repairs", 9_000), row("2026-12-07", "Repairs", 20),
  row("2026-11-08", "Netflix", 300, { category: "Subscriptions" as Transaction["category"] }),
  row("2026-11-09", "Gas", 15, { description: "transfer fee" }),
  row("2026-11-10", "", 600, { type: "Transfer" as Transaction["type"], category: "" as Transaction["category"] }),
  row("2026-11-11", "", 5_000, { type: "Transfer" as Transaction["type"], category: "" as Transaction["category"], toWallet: "Wallet B" }),
];
const HARD =
  "Look only at October to December. Take out Repairs and Camping because those were one time. Which of my other kinds went up from October to November and then came down in December? For the one that cost the most in November, how much would I have saved if November had cost the same as October, and is that enough to pay everything I still owe Pay Later? Dont count bills and fees, and show the sums.";

describe("kinds that moved a certain way, and what follows", () => {
  const ask = readKindPath(HARD, asOf, KINDS, ["Pay Later", "Bank Loan"])!;

  it("reads every part of it", () => {
    expect(ask).toEqual({
      months: ["2026-10", "2026-11", "2026-12"],
      steps: [
        { from: "2026-10", to: "2026-11", way: "up" },
        { from: "2026-11", to: "2026-12", way: "down" },
      ],
      without: ["Camping", "Repairs"],
      noBills: true,
      noFees: true,
      pick: { by: "most", month: "2026-11" },
      sameAs: { month: "2026-11", as: "2026-10" },
      toPay: "Pay Later",
    });
  });

  it("works it out, with fees, bills and what moved between their own accounts left out", () => {
    const work = workKindPath(ask, ROWS);
    expect(work.rows.map((r) => [r.kind, ...Object.values(r.by)])).toEqual([
      ["Drinks", 50_000, 200_000, 70_000],
      ["Pets", 10_000, 90_000, 30_000],
      ["Money Send", 0, 60_000, 0],
    ]);
    expect(work.picked).toBe("Drinks");
    expect(work.saved).toBe(150_000);
    expect(work.bigger?.kind).toBe("Food");
  });

  it("says the answer first, then the sums, and how far off it is", () => {
    const words = kindPathWords(ask, workKindPath(ask, ROWS), 200_000, asOf);
    expect(words.split("\n")[0]).toBe("**Drinks, and it is not enough.** Had November cost the same as October, you would have kept ₱1,500.00. You still owe Pay Later ₱2,000.00, so you would be ₱500.00 short.");
    expect(words).toContain("Drinks: ₱2,000.00 \u2212 ₱500.00 = ₱1,500.00 kept");
    expect(words).toContain("With Pets kept the same too, it would be enough: ₱2,300.00");
    expect(words).toContain("Food cost more in November but is not one of them: it went down, ₱4,000.00 in October and ₱3,500.00 in November.");
    expect(words).toContain("December is counted up to the 28th");
    expect(kindPathWords(ask, workKindPath(ask, ROWS), 100_000, asOf)).toContain("it is enough");
    expect(kindPathWords(ask, workKindPath(ask, ROWS), 0, asOf)).toContain("you owe Pay Later nothing");
  });

  it("is read however it is said, with only the parts it has", () => {
    const short = readKindPath("which categories increased in october then dropped in november, except food", asOf, KINDS)!;
    expect(short.months).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(short.without).toEqual(["Food"]);
    expect([short.pick, short.sameAs, short.toPay]).toEqual([null, null, null]);
    const most = readKindPath("What things went up from October to November and then went down in December, and which one went up the most?", asOf, KINDS)!;
    expect(most.pick).toEqual({ by: "rise" });
    expect(kindPathWords(most, workKindPath(most, ROWS), null, asOf)).toContain("Repairs went up the most, by ₱8,990.00");
  });

  it.each(["which kinds went up from October to November", "why did my food go up in November", "what did I buy in October", "my spending went up in November then what", "list my food entries from October to December"])("leaves alone: %s", (q) =>
    expect(readKindPath(q, asOf, KINDS)).toBeNull(),
  );

  it("says so when none did", () => {
    expect(kindPathWords(ask, workKindPath(ask, []), 100_000, asOf)).toContain("**None of them went up from October to November, then down in December.**");
  });
});

describe("leaving something out of a sum is not counting a wallet", () => {
  const holds = (): number => 100_000;
  it("never asks what an account really holds", () => {
    expect(readInvestigateAsk(HARD.replace("Pay Later", "Acme Credit"), ["Acme", "Cash"], holds, asOf)).toBeNull();
    expect(readInvestigateAsk("dont count what I paid from cash", ["Acme", "Cash"], holds, asOf)).toBeNull();
  });
  it("still hears one that was counted", () => {
    expect(readInvestigateAsk("I counted my cash and it is 300", ["Acme", "Cash"], holds, asOf)).toMatchObject({ account: "Cash", actual: 30_000 });
  });
});

describe("a few plain questions in one message", () => {
  it("are answered one by one", () => {
    expect(lineAsks("Compare October and November. How does today compare to a usual day? List the bills still due.")).toEqual([
      "Compare October and November.",
      "How does today compare to a usual day?",
      "List the bills still due.",
    ]);
    expect(lineAsks("Compare my food in October and November. Then what did I spend today against a normal day?")).toHaveLength(2);
  });
  it("reads today held against a usual day, never a thing called compare", () => {
    expect(readAskedFigure("How does today compare to a usual day?", { asOf, kinds: KINDS, debts: [] })).toEqual({ kind: "today" });
  });
  it.each([
    "How much did I spend in December? Is that a lot?",
    "How much did I spend on food in October? How much in November?",
    "Will December be short? Show December as a chart too.",
    "What did I spend on food? I think I lost some money.",
    "How much is left this month? Set a limit of 500 for food.",
    "What did I spend on food this month?",
    HARD,
  ])("stays whole: %s", (q) => expect(lineAsks(q)).toBeNull());
});

describe("a model's answer is held to what was worked out for it", () => {
  const ask = readKindPath(HARD, asOf, KINDS, ["Pay Later"])!;
  const own = kindPathWords(ask, workKindPath(ask, ROWS), 200_000, asOf);
  it.each([
    ["the wrong kind and a made-up saving", "Food cost the most in November, so you would have saved 5,000.00 and that is enough to pay Pay Later."],
    ["the other verdict on the right figures", "Drinks. You would have saved ₱1,500.00, which is enough for the ₱2,000.00 you owe."],
    ["one figure of its own", "Drinks, and it is not enough: ₱1,500.00 kept against ₱2,350.00 owed."],
    ["none of the figures it opens with", "Pets went from ₱100.00 to ₱900.00, so it is not enough."],
  ])("not said: %s", (_, text) => expect(offWhole(text, own)).toBe(true));
  it.each([
    "**Drinks, but it is not enough.** Keeping it at October's cost saves ₱1,500.00, and Pay Later is still owed ₱2,000.00: ₱500.00 short.",
    "It would not be enough. Drinks would have saved about ₱1,500, and with Pets as well it would be enough: ₱2,300.00.",
    "To see whether it is enough: ₱2,000.00 less ₱1,500.00 leaves ₱500.00, so no, it isn't enough.",
    own,
  ])("said: %s", (text) => expect(offWhole(text, own)).toBe(false));
  it("has nothing to say about an answer with no figures worked out", () => expect(offWhole("Nothing is doubled.", "**Nothing is doubled.**")).toBe(false));
});

describe("a table the model spelled out as a list", () => {
  const ask = readKindPath(HARD, asOf, KINDS, ["Pay Later"])!;
  const own = kindPathWords(ask, workKindPath(ask, ROWS), 200_000, asOf);
  const table = own.split("\n").filter((l) => l.startsWith("|")).join("\n");
  const list = "- Drinks: October ₱500.00, November ₱2,000.00, December ₱700.00\n- Pets: October ₱100.00, November ₱900.00, December ₱300.00\n- **Money Send**: October ₱0.00, November ₱600.00, December ₱0.00";
  const said = (rows: string): string => `Drinks, and it is not enough.\n\nKinds that went up:\n\n${rows}\n\n**Sums**\n\n- ₱2,000.00 \u2212 ₱500.00 = ₱1,500.00`;
  it("is a table again, in its place, with the words round it kept", () => {
    expect(withWholeTable(said(list), own)).toBe(said(table));
    expect(withWholeTable(said(table), own)).toBe(said(table));
    const under = "- Drinks\n  - October: ₱500.00\n  - November: ₱2,000.00\n  - December: ₱700.00\n- Pets\n  - October: ₱100.00\n  - November: ₱900.00\n- Money Send\n  - October: ₱0.00\n  - November: ₱600.00";
    expect(withWholeTable(said(under), own)).toBe(said(table));
  });
  it("stays a list when a row is missing or its figures are another's", () => {
    const short = said(list.split("\n").slice(0, 2).join("\n"));
    expect(withWholeTable(short, own)).toBe(short);
    const wrong = said(list.replace("₱900.00", "₱2,000.00"));
    expect(withWholeTable(wrong, own)).toBe(wrong);
  });
  it("writes a sum with its signs", () => {
    expect(withSigns("- ₱2,000.00 minus ₱500.00 equals ₱1,500.00 saved")).toBe("- ₱2,000.00 \u2212 ₱500.00 = ₱1,500.00 saved");
    expect(withSigns("**₱100.00** plus ₱50.00 plus ₱5.00 is **₱155.00**.")).toBe("**₱100.00** + ₱50.00 + ₱5.00 = **₱155.00**.");
    expect(withSigns("The budget is ₱500.00, minus what you spent.")).toBe("The budget is ₱500.00, minus what you spent.");
  });
});
